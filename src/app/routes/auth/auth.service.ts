import * as bcrypt from 'bcryptjs';
import { RegisterInput } from './register-input.model';
import prisma from '../../../prisma/prisma-client';
import HttpException from '../../models/http-exception.model';
import { RegisteredUser } from './registered-user.model';
import generateToken from './token.utils';
import { User } from './user.model';

const checkUserUniqueness = async (email: string, username: string) => {
  const existingUserByEmail = await prisma.user.findUnique({
    where: {
      email,
    },
    select: {
      id: true,
    },
  });

  const existingUserByUsername = await prisma.user.findUnique({
    where: {
      username,
    },
    select: {
      id: true,
    },
  });

  if (existingUserByEmail || existingUserByUsername) {
    throw new HttpException(422, {
      errors: {
        ...(existingUserByEmail ? { email: ['has already been taken'] } : {}),
        ...(existingUserByUsername ? { username: ['has already been taken'] } : {}),
      },
    });
  }
};

export const createUser = async (input: RegisterInput): Promise<RegisteredUser> => {
  const email = input.email?.trim();
  const username = input.username?.trim();
  const password = input.password?.trim();
  const { image, bio, demo } = input;

  if (!email) {
    throw new HttpException(422, { errors: { email: ["can't be blank"] } });
  }

  if (!username) {
    throw new HttpException(422, { errors: { username: ["can't be blank"] } });
  }

  if (!password) {
    throw new HttpException(422, { errors: { password: ["can't be blank"] } });
  }

  await checkUserUniqueness(email, username);

  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: {
      username,
      email,
      password: hashedPassword,
      ...(image ? { image } : {}),
      ...(bio ? { bio } : {}),
      ...(demo ? { demo } : {}),
    },
    select: {
      id: true,
      email: true,
      username: true,
      bio: true,
      image: true,
      role: true,
    },
  });

  return {
    ...user,
    token: generateToken(user.id),
  };
};

export const login = async (userPayload: any) => {
  const email = userPayload.email?.trim();
  const password = userPayload.password?.trim();

  if (!email) {
    throw new HttpException(422, { errors: { email: ["can't be blank"] } });
  }

  if (!password) {
    throw new HttpException(422, { errors: { password: ["can't be blank"] } });
  }

  const user = await prisma.user.findUnique({
    where: {
      email,
    },
    select: {
      id: true,
      email: true,
      username: true,
      password: true,
      bio: true,
      image: true,
      role: true,
      isLocked: true,
    },
  });

  if (user) {
    const match = await bcrypt.compare(password, user.password);

    if (match && user.isLocked) {
      throw new HttpException(403, { errors: { 'tài khoản': ['đã bị quản trị viên khoá'] } });
    }

    if (match) {
      return {
        email: user.email,
        username: user.username,
        bio: user.bio,
        image: user.image,
        role: user.role,
        token: generateToken(user.id),
      };
    }
  }

  throw new HttpException(403, {
    errors: {
      'email or password': ['is invalid'],
    },
  });
};

export const getCurrentUser = async (id: number) => {
  const user = (await prisma.user.findUnique({
    where: {
      id,
    },
    select: {
      id: true,
      email: true,
      username: true,
      bio: true,
      image: true,
      role: true,
    },
  })) as User;

  // Token hợp lệ nhưng tài khoản không còn trong CSDL (ví dụ token tạo khi hệ thống dùng CSDL khác):
  // trả 401 để giao diện đăng xuất, thay vì lỗi 500 làm Nginx tính là bản đang phục vụ bị lỗi.
  if (!user) {
    throw new HttpException(401, { errors: { token: ['is invalid'] } });
  }

  return {
    ...user,
    token: generateToken(user.id),
  };
};

export const updateUser = async (userPayload: any, id: number) => {
  const { image, bio } = userPayload;
  // v3.1.0: không gửi trường nào thì giữ nguyên; gửi email/username rỗng là lỗi (chỉ image, bio được rỗng)
  const email = userPayload.email === undefined ? undefined : String(userPayload.email ?? '').trim();
  const username = userPayload.username === undefined ? undefined : String(userPayload.username ?? '').trim();
  // mật khẩu rỗng nghĩa là không đổi (cắt khoảng trắng giống createUser và login)
  const password = String(userPayload.password ?? '').trim();
  let hashedPassword;

  if (email === '') {
    throw new HttpException(422, { errors: { email: ['không được để trống'] } });
  }
  if (username === '') {
    throw new HttpException(422, { errors: { 'tên người dùng': ['không được để trống'] } });
  }

  if (password) {
    hashedPassword = await bcrypt.hash(password, 10);
  }

  const user = await prisma.user.update({
    where: {
      id: id,
    },
    data: {
      ...(email ? { email } : {}),
      ...(username ? { username } : {}),
      ...(password ? { password: hashedPassword } : {}),
      // v3.1.0: gửi chuỗi rỗng để gỡ ảnh đại diện / xoá giới thiệu (trước đây chuỗi rỗng bị bỏ qua)
      ...(image !== undefined ? { image: image ? String(image) : null } : {}),
      ...(bio !== undefined ? { bio: bio ? String(bio) : null } : {}),
    },
    select: {
      id: true,
      email: true,
      username: true,
      bio: true,
      image: true,
      role: true,
    },
  });

  return {
    ...user,
    token: generateToken(user.id),
  };
};
