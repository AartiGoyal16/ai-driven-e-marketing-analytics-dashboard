// src/graphql/authMutations.ts
import { gql } from '@apollo/client';

export const LOGIN_MUTATION = gql`
  mutation Login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      id
      name
      email
      role
      jobTitle
      company
      bio
      avatarAccent
    }
  }
`;

export const REGISTER_MUTATION = gql`
  mutation Register(
    $name: String
    $jobTitle: String
    $company: String
    $email: String!
    $password: String!
  ) {
    register(
      name: $name
      jobTitle: $jobTitle
      company: $company
      email: $email
      password: $password
    ) {
      id
      name
      email
      role
      jobTitle
      company
      bio
      avatarAccent
    }
  }
`;

export const UPDATE_PROFILE_MUTATION = gql`
  mutation UpdateProfile(
    $name: String!
    $jobTitle: String
    $company: String
    $bio: String
    $avatarAccent: String
  ) {
    updateProfile(
      name: $name
      jobTitle: $jobTitle
      company: $company
      bio: $bio
      avatarAccent: $avatarAccent
    ) {
      id
      name
      email
      role
      jobTitle
      company
      bio
      avatarAccent
      created_at
    }
  }
`;

export const REQUEST_PASSWORD_RESET_MUTATION = gql`
  mutation RequestPasswordReset($email: String!) {
    requestPasswordReset(email: $email) {
      success
      message
      deliveryMode
    }
  }
`;

export const VERIFY_RESET_CODE_MUTATION = gql`
  mutation VerifyResetCode($email: String!, $code: String!) {
    verifyResetCode(email: $email, code: $code)
  }
`;

export const RESET_PASSWORD_MUTATION = gql`
  mutation ResetPassword($email: String!, $code: String!, $newPassword: String!) {
    resetPassword(email: $email, code: $code, newPassword: $newPassword)
  }
`;

export const CHANGE_PASSWORD_MUTATION = gql`
  mutation ChangePassword($currentPassword: String!, $newPassword: String!) {
    changePassword(currentPassword: $currentPassword, newPassword: $newPassword)
  }
`;
